import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { aiEnabled } from '@/lib/ai/config'
import {
  extractQuoteScope,
  __quoteScopeOcrLimits,
} from '@/lib/ai/quote-scope-ocr'
import { recordOpsInteraction } from '@/lib/ops-log/write'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function bad(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status })
}

/**
 * Vision / text OCR: client work-scope → quote line drafts.
 * Body: { files?: [{ dataBase64, mimeType? }], text?: string }  (max MAX_PAGES images)
 */
export async function POST(request: Request) {
  try {
    const session = await getSession().catch(() => null)
    if (!session) return bad('未登入', 401)
    const { requireModule, ModuleDisabledError } = await import('@/lib/modules')
    try {
      await requireModule('quotes-ops')
      await requireModule('ai')
    } catch (e) {
      if (e instanceof ModuleDisabledError) return bad(e.message, 403)
      throw e
    }
    if (!can(session, 'manageQuotes') && !can(session, 'viewQuotes')) {
      return bad('權限不足', 403)
    }
    if (!aiEnabled()) {
      return bad('未設定 OPENAI_API_KEY，無法辨識工程範圍', 503)
    }

    const body = (await request.json()) as {
      files?: Array<{ dataBase64?: string; mimeType?: string }>
      dataBase64?: string
      text?: string
    }

    const pastedText = String(body.text || '').trim()

    const fileParts =
      Array.isArray(body.files) && body.files.length
        ? body.files
        : body.dataBase64
          ? [{ dataBase64: body.dataBase64 }]
          : []

    const buffers: Buffer[] = []
    for (const part of fileParts.slice(0, __quoteScopeOcrLimits.MAX_PAGES)) {
      const b64 = String(part.dataBase64 || '').replace(/^data:[^;]+;base64,/, '')
      if (!b64) continue
      let buffer: Buffer
      try {
        buffer = Buffer.from(b64, 'base64')
      } catch {
        return bad('base64 解碼失敗')
      }
      if (!buffer.length || buffer.length > 12 * 1024 * 1024) {
        return bad('圖像過大或空白')
      }
      buffers.push(buffer)
    }

    if (!buffers.length && !pastedText) {
      return bad('請貼上文字或上載圖像／PDF（轉圖後）')
    }

    const result = await extractQuoteScope({
      buffers,
      text: pastedText || undefined,
    })

    if (!result.ok) {
      recordOpsInteraction({
        channel: 'WEB',
        kind: 'WEB_QUOTE_OCR',
        outcome: 'FAILED',
        actorUserId: session.userId,
        path: '/api/quotes/scope-ocr',
        narrative: `${session.name} 報價範圍 OCR 失敗：${result.error}`,
        metrics: {
          detail: result.detail,
          httpStatus: result.httpStatus,
          pageCount: buffers.length,
          hadText: Boolean(pastedText),
        },
      })
      // Prefer the human explanation (error) over raw provider detail for the UI.
      return bad(result.error, 502, { detail: result.detail })
    }

    recordOpsInteraction({
      channel: 'WEB',
      kind: 'WEB_QUOTE_OCR',
      outcome: result.lines.length ? 'OK' : 'NEED_INFO',
      actorUserId: session.userId,
      path: '/api/quotes/scope-ocr',
      narrative: `${session.name} 報價範圍 OCR：${result.lines.length} 行草稿（${buffers.length} 頁${pastedText ? '+文字' : ''}）`,
      metrics: {
        lineCount: result.lines.length,
        pageCount: buffers.length,
        warningCount: result.warnings.length,
        hadText: Boolean(pastedText),
        hadTranscript: Boolean(result.transcribedText),
      },
    })

    return NextResponse.json({
      ok: true,
      title: result.title,
      notes: result.notes,
      workDate: result.workDate,
      location: result.location,
      lines: result.lines,
      warnings: result.warnings,
      pageCount: buffers.length,
      transcribedText: result.transcribedText || null,
      partial: result.lines.length > 0 && result.warnings.length > 0,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[quotes/scope-ocr]', msg)
    return bad(`辨識失敗：${msg}`, 500)
  }
}
