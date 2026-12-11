/**
 * Shared client-side helpers for ledger CSV / XLSX + attachment ZIP packs.
 * Record identifiers: schema uses UUID `id` only; voucher codes (V001…) are
 * sequential export labels paired with a short id for folder names.
 */

export type SpreadsheetColumn = {
  id: string
  label: string
}

export type LedgerAttachmentSource = {
  id?: string
  attachmentUrl?: string | null
  attachments?: Array<{ fileUrl?: string | null } | null> | null
}

export type PreparedLedgerAttachment = {
  voucherNo: string
  /** e.g. V001_a1b2c3d4 — folder / cross-ref key */
  recordCode: string
  recordId: string
  folderRelative: string
  fileNames: string[]
  /** Paths relative to zip root, empty when no files */
  filePaths: string[]
}

/** Neutralize leading spreadsheet formula markers (CSV injection). */
export function csvEscape(value: string) {
  let s = String(value ?? '')
  // Excel/Sheets treat cells starting with these as formulas when opening CSV.
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`
  }
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function buildCsv(headers: string[], rows: string[][]) {
  const lines = [headers.map(csvEscape).join(',')]
  for (const row of rows) {
    lines.push(row.map((cell) => csvEscape(cell ?? '')).join(','))
  }
  return '\uFEFF' + lines.join('\n')
}

export function safeFilePart(value: string, max = 36) {
  return (
    String(value || '-')
      .replace(/\.\./g, '_')
      .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, max) || 'na'
  )
}

const SAFE_ATTACHMENT_EXTS = new Set([
  'bin',
  'bmp',
  'gif',
  'heic',
  'heif',
  'ico',
  'jpg',
  'jpeg',
  'pdf',
  'png',
  'svg',
  'tif',
  'tiff',
  'webp',
])

/** Alphanumeric-only extension for ZIP entry names (blocks path traversal via MIME subtype). */
export function safeAttachmentExt(raw: string) {
  let ext = String(raw || 'bin')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8)
  if (ext === 'jpeg') ext = 'jpg'
  if (!ext || !SAFE_ATTACHMENT_EXTS.has(ext)) return 'bin'
  return ext === 'jpeg' ? 'jpg' : ext
}

export function padVoucherNo(index: number) {
  return `V${String(index).padStart(3, '0')}`
}

/** First 8 hex chars of a UUID (or truncated id). */
export function shortRecordId(recordId: string) {
  return String(recordId || '')
    .replace(/-/g, '')
    .slice(0, 8)
    .toLowerCase() || 'unknown'
}

/** Human-readable export code: voucher + short record id. */
export function recordExportCode(voucherNo: string, recordId: string) {
  return `${voucherNo}_${shortRecordId(recordId)}`
}

export function extFromDataUrl(dataUrl: string) {
  const mimeMatch = String(dataUrl).match(/^data:([^;,]+)(?:;[^;,]*)*;base64,/i)
  const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'application/octet-stream'
  if (mimeType.includes('pdf')) return 'pdf'
  if (mimeType === 'image/x-icon' || mimeType === 'image/vnd.microsoft.icon') return 'ico'
  const subtype = mimeType.split('/').pop() || 'bin'
  return safeAttachmentExt(subtype === 'x-icon' ? 'ico' : subtype)
}

export function dataUrlToUint8(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',')
    if (commaIdx < 0) return null
    const header = dataUrl.slice(0, commaIdx)
    const data = dataUrl.slice(commaIdx + 1)
    const isBase64 = /;base64/i.test(header)
    if (isBase64) {
      const rawBin = atob(data)
      const u8 = new Uint8Array(rawBin.length)
      for (let b = 0; b < rawBin.length; b++) u8[b] = rawBin.charCodeAt(b)
      return u8
    }
    return new TextEncoder().encode(decodeURIComponent(data))
  } catch {
    return null
  }
}

export function collectAttachmentUrls(record: LedgerAttachmentSource): string[] {
  const urls: string[] = []
  if (Array.isArray(record?.attachments)) {
    record.attachments.forEach((a) => {
      if (a?.fileUrl && !urls.includes(a.fileUrl)) urls.push(a.fileUrl)
    })
  }
  if (record?.attachmentUrl && !urls.includes(record.attachmentUrl)) {
    urls.push(record.attachmentUrl)
  }
  return urls
}

function xmlEscape(value: string) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function excelCellXml(value: string, col: number, row: number) {
  const ref = `${colToLetters(col)}${row}`
  const text = String(value ?? '').slice(0, 32767)
  // Prefer numeric cells when the value is a plain number (keeps Excel math friendly).
  if (text !== '' && /^-?\d+(\.\d+)?$/.test(text)) {
    return `<c r="${ref}"><v>${text}</v></c>`
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(text)}</t></is></c>`
}

function colToLetters(col1Based: number) {
  let n = col1Based
  let s = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    s = String.fromCharCode(65 + rem) + s
    n = Math.floor((n - 1) / 26)
  }
  return s || 'A'
}

type JSZipLike = {
  file: (path: string, data: string | Uint8Array) => unknown
  generateAsync: (opts: { type: 'uint8array' }) => Promise<Uint8Array>
}

type JSZipConstructor = new () => JSZipLike

/**
 * Minimal OOXML workbook (no external xlsx dependency).
 * Uses JSZip already present in the app.
 */
export async function buildSimpleXlsx(
  JSZip: JSZipConstructor,
  sheetName: string,
  headers: string[],
  rows: string[][]
): Promise<Uint8Array> {
  const zip = new JSZip()
  const safeSheet = safeFilePart(sheetName, 31).replace(/'/g, '') || 'Sheet1'

  const sheetRowsXml: string[] = []
  const headerCells = headers
    .map((h, i) => excelCellXml(h, i + 1, 1))
    .join('')
  sheetRowsXml.push(`<row r="1">${headerCells}</row>`)
  rows.forEach((row, ri) => {
    const r = ri + 2
    const cells = headers
      .map((_, i) => excelCellXml(row[i] ?? '', i + 1, r))
      .join('')
    sheetRowsXml.push(`<row r="${r}">${cells}</row>`)
  })

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    ${sheetRowsXml.join('\n    ')}
  </sheetData>
</worksheet>`

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${xmlEscape(safeSheet)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

  zip.file('[Content_Types].xml', contentTypes)
  zip.file('_rels/.rels', rootRels)
  zip.file('xl/workbook.xml', workbookXml)
  zip.file('xl/_rels/workbook.xml.rels', workbookRels)
  zip.file('xl/worksheets/sheet1.xml', sheetXml)

  return zip.generateAsync({ type: 'uint8array' })
}

export type PackAttachmentFileHint = {
  dateIso?: string
  typeCode?: string
  categoryPart?: string
  amountAbs?: number
}

/**
 * Writes each record’s attachments under attachmentsFolder/<recordCode>/…
 * and returns cross-reference metadata for spreadsheet rows.
 */
export function packRecordAttachments(opts: {
  zip: { folder: (name: string) => { file: (name: string, data: Uint8Array) => unknown } | null }
  attachmentsFolder: string
  recordIndex: number
  recordId: string
  urls: string[]
  hint?: PackAttachmentFileHint
}): PreparedLedgerAttachment {
  const voucherNo = padVoucherNo(opts.recordIndex)
  const recordCode = recordExportCode(voucherNo, opts.recordId)
  const folderRelative = `${opts.attachmentsFolder}/${recordCode}`
  const fileNames: string[] = []
  const filePaths: string[] = []

  const recordFolder = opts.zip.folder(folderRelative)

  opts.urls.forEach((dataUrl, k) => {
    const ext = safeAttachmentExt(extFromDataUrl(dataUrl))
    const suffix = opts.urls.length > 1 ? `_${k + 1}` : ''
    const parts = [
      safeFilePart(recordCode + suffix, 48),
      opts.hint?.dateIso ? safeFilePart(opts.hint.dateIso, 16) : undefined,
      opts.hint?.typeCode ? safeFilePart(opts.hint.typeCode, 8) : undefined,
      opts.hint?.categoryPart ? safeFilePart(opts.hint.categoryPart, 24) : undefined,
      opts.hint?.amountAbs != null ? safeFilePart(opts.hint.amountAbs.toFixed(2), 16) : undefined,
    ].filter(Boolean)
    const fileName = `${parts.join('_')}.${ext}`
    fileNames.push(fileName)
    // Always join under the record folder; never accept absolute / parent segments from inputs
    filePaths.push(`${folderRelative}/${fileName}`)

    if (recordFolder && dataUrl.startsWith('data:')) {
      const bytes = dataUrlToUint8(dataUrl)
      if (bytes) recordFolder.file(fileName, bytes)
    }
  })

  return {
    voucherNo,
    recordCode,
    recordId: opts.recordId,
    folderRelative,
    fileNames,
    filePaths,
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(url)
}

export function ymdStamp(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}
