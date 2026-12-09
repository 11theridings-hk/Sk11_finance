import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { writeAudit } from '@/lib/audit'
import { bufferToWebp, imageDataUrl } from '@/lib/media/server-webp'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_SCHEDULE_ATTACHMENTS = 20
const MAX_ATTACHMENT_BYTES = 3.5 * 1024 * 1024

type JsonUpload = {
  projectId?: string
  itemId?: string
  files?: Array<{
    sourceName?: string
    fileName?: string
    mimeType?: string
    dataBase64?: string
  }>
}

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status })
}

export async function GET() {
  // Lightweight probe for deploy debugging
  let sharpOk = false
  let sharpError: string | null = null
  try {
    const sharpMod = await import('sharp')
    const buf = await sharpMod
      .default({
        create: { width: 8, height: 8, channels: 3, background: { r: 0, g: 0, b: 0 } },
      })
      .webp()
      .toBuffer()
    sharpOk = buf.length > 0
  } catch (err) {
    sharpError = err instanceof Error ? err.message : String(err)
  }

  let dbOk = false
  let dbError: string | null = null
  try {
    await prisma.$queryRaw`SELECT 1`
    dbOk = true
    // Probe attachment columns exist
    await prisma.$queryRaw`SELECT "scheduleItemId", "sourceName" FROM "Attachment" LIMIT 0`
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err)
  }

  return NextResponse.json({
    ok: true,
    sharpOk,
    sharpError,
    dbOk,
    dbError,
    note: 'POST JSON { projectId, itemId, files:[{sourceName,fileName,mimeType,dataBase64}] }',
  })
}

export async function POST(request: Request) {
  try {
    const session = await getSession().catch(() => null)
    if (!session) return bad('未登入', 401)
    const { requireModule, ModuleDisabledError } = await import('@/lib/modules')
    try {
      await requireModule('quotes-ops')
    } catch (e) {
      if (e instanceof ModuleDisabledError) return bad(e.message, 403)
      throw e
    }
    if (!can(session, 'updateProjectLog')) return bad('權限不足', 403)

    const contentType = request.headers.get('content-type') || ''
    let projectId = ''
    let itemId = ''
    const uploads: Array<{ buffer: Buffer; sourceName: string; fileName: string }> = []

    if (contentType.includes('application/json')) {
      const body = (await request.json()) as JsonUpload
      projectId = String(body.projectId || '').trim()
      itemId = String(body.itemId || '').trim()
      for (const file of body.files || []) {
        const b64 = String(file.dataBase64 || '').replace(/^data:[^;]+;base64,/, '')
        if (!b64) continue
        let buffer: Buffer
        try {
          buffer = Buffer.from(b64, 'base64')
        } catch {
          return bad('base64 解碼失敗')
        }
        if (!buffer.length) continue
        uploads.push({
          buffer,
          sourceName: String(file.sourceName || file.fileName || 'upload'),
          fileName: String(file.fileName || 'upload.jpg'),
        })
      }
    } else {
      // Backward-compatible multipart
      let formData: FormData
      try {
        formData = await request.formData()
      } catch {
        return bad('上傳內容過大或格式錯誤（請用較小檔案／較少頁數）', 413)
      }
      projectId = String(formData.get('projectId') || '').trim()
      itemId = String(formData.get('itemId') || '').trim()
      const sourceNames = formData.getAll('sourceNames').map((v) => String(v || ''))
      let i = 0
      for (const entry of formData.getAll('files')) {
        if (typeof entry === 'string') continue
        const blob = entry as Blob & { name?: string }
        if (!blob || typeof blob.arrayBuffer !== 'function' || !blob.size) continue
        uploads.push({
          buffer: Buffer.from(await blob.arrayBuffer()),
          sourceName: sourceNames[i] || blob.name || `upload-${i + 1}`,
          fileName: blob.name || `upload-${i + 1}.jpg`,
        })
        i += 1
      }
    }

    if (!projectId || !itemId) return bad('缺少 projectId／itemId')
    if (uploads.length === 0) return bad('請選擇檔案（未收到上傳內容）')

    const item = await prisma.scheduleItem.findFirst({
      where: { id: itemId, projectId },
      include: { _count: { select: { attachments: true } } },
    })
    if (!item) return bad('工作項目不存在', 404)

    if (item._count.attachments + uploads.length > MAX_SCHEDULE_ATTACHMENTS) {
      return bad(`每項工作最多 ${MAX_SCHEDULE_ATTACHMENTS} 張附件`)
    }

    const created: Array<{ id: string; fileName: string | null; mimeType: string | null }> = []

    for (const file of uploads) {
      if (file.buffer.length > 12 * 1024 * 1024) {
        return bad(`檔案過大：${file.sourceName}`)
      }
      const converted = await bufferToWebp(file.buffer)
      if (converted.size > MAX_ATTACHMENT_BYTES) {
        return bad(`壓縮後仍過大：${file.sourceName}`)
      }
      const baseName = (file.sourceName.replace(/\.[^.]+$/, '') || 'drawing').slice(0, 80)
      const ext = converted.mimeType === 'image/png' ? 'png' : converted.mimeType === 'image/jpeg' ? 'jpg' : 'webp'
      const row = await prisma.attachment.create({
        data: {
          projectId,
          scheduleItemId: itemId,
          fileUrl: imageDataUrl(converted.buffer, converted.mimeType),
          fileName: `${baseName}.${ext}`,
          mimeType: converted.mimeType,
          size: converted.size,
          sourceName: file.sourceName.slice(0, 200),
          note:
            converted.width && converted.height
              ? `${converted.mimeType} ${converted.width}×${converted.height}`
              : converted.mimeType,
        },
        select: { id: true, fileName: true, mimeType: true },
      })
      created.push(row)
    }

    await writeAudit({
      entityType: 'ScheduleItem',
      entityId: itemId,
      projectId,
      action: 'ATTACH',
      summary: `工作附件＋${created.length}：${item.title}`,
      actorId: session.userId,
    })

    return NextResponse.json({ ok: true, count: created.length, attachments: created })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[schedule/attachments]', msg)
    if (/scheduleItemId|Unknown argument|column .* does not exist/i.test(msg)) {
      return bad('資料庫尚未更新（請部署 migration：schedule_item_attachments）', 500)
    }
    return bad(`轉換／儲存失敗：${msg}`, 500)
  }
}
