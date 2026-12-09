import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { writeAudit } from '@/lib/audit'
import { bufferToWebp, imageDataUrl } from '@/lib/media/server-webp'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_ENTITY_ATTACHMENTS = 40
const MAX_ATTACHMENT_BYTES = 3.5 * 1024 * 1024

type JsonUpload = {
  entityId?: string
  files?: Array<{
    displayName?: string
    sourceName?: string
    fileName?: string
    mimeType?: string
    dataBase64?: string
  }>
}

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status })
}

export async function POST(request: Request) {
  try {
    const session = await getSession().catch(() => null)
    if (!session) return bad('未登入', 401)
    const { requireModule, ModuleDisabledError } = await import('@/lib/modules')
    try {
      await requireModule('entities')
    } catch (e) {
      if (e instanceof ModuleDisabledError) return bad(e.message, 403)
      throw e
    }
    if (!can(session, 'manageEntities')) return bad('權限不足', 403)

    const contentType = request.headers.get('content-type') || ''
    if (!contentType.includes('application/json')) {
      return bad('請以 JSON 上傳')
    }

    const body = (await request.json()) as JsonUpload
    const entityId = String(body.entityId || '').trim()
    if (!entityId) return bad('缺少 entityId')

    const entity = await prisma.entity.findUnique({
      where: { id: entityId },
      include: { _count: { select: { attachments: true } } },
    })
    if (!entity) return bad('實體不存在', 404)

    const uploads: Array<{ buffer: Buffer; displayName: string; originalName: string }> = []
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
      const originalName = String(file.sourceName || file.fileName || 'upload').slice(0, 200)
      const displayName =
        String(file.displayName || '').trim() || originalName.replace(/\.[^.]+$/, '')
      uploads.push({
        buffer,
        displayName: displayName.slice(0, 120),
        originalName,
      })
    }

    if (uploads.length === 0) return bad('請選擇檔案（未收到上傳內容）')
    if (entity._count.attachments + uploads.length > MAX_ENTITY_ATTACHMENTS) {
      return bad(`每個實體最多 ${MAX_ENTITY_ATTACHMENTS} 個文件`)
    }

    const created: Array<{ id: string; fileName: string | null; sourceName: string | null }> = []

    for (const file of uploads) {
      if (file.buffer.length > 12 * 1024 * 1024) {
        return bad(`檔案過大：${file.displayName}`)
      }
      const converted = await bufferToWebp(file.buffer)
      if (converted.size > MAX_ATTACHMENT_BYTES) {
        return bad(`壓縮後仍過大：${file.displayName}`)
      }
      const baseName = (file.displayName.replace(/\.[^.]+$/, '') || 'document').slice(0, 80)
      const ext =
        converted.mimeType === 'image/png'
          ? 'png'
          : converted.mimeType === 'image/jpeg'
            ? 'jpg'
            : 'webp'
      const row = await prisma.attachment.create({
        data: {
          entityId,
          fileUrl: imageDataUrl(converted.buffer, converted.mimeType),
          fileName: `${baseName}.${ext}`,
          mimeType: converted.mimeType,
          size: converted.size,
          sourceName: file.displayName.slice(0, 200),
          note: [
            file.originalName !== file.displayName ? `來源 ${file.originalName}` : null,
            converted.width && converted.height
              ? `${converted.mimeType} ${converted.width}×${converted.height}`
              : converted.mimeType,
          ]
            .filter(Boolean)
            .join(' · '),
        },
        select: { id: true, fileName: true, sourceName: true },
      })
      created.push(row)
    }

    await writeAudit({
      entityType: 'Entity',
      entityId,
      action: 'ATTACH',
      summary: `實體文件＋${created.length}：${entity.name}`,
      actorId: session.userId,
    })

    return NextResponse.json({ ok: true, count: created.length, attachments: created })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[entities/attachments]', msg)
    if (/entityId|Unknown argument|column .* does not exist/i.test(msg)) {
      return bad('資料庫尚未更新（請部署 migration：entity_attachments）', 500)
    }
    return bad(`轉換／儲存失敗：${msg}`, 500)
  }
}
