import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canCreateLedger } from '@/lib/roles'
import { aiEnabled } from '@/lib/ai/config'
import { extractLedgerFieldsFromImage } from '@/lib/ai/ledger-ocr'
import { recordOpsInteraction } from '@/lib/ops-log/write'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status })
}

/**
 * Vision OCR for pending ledger attachments (before save).
 * Body: { dataBase64, mimeType?, hintType?: INCOME|EXPENSE }
 */
export async function POST(request: Request) {
  try {
    const session = await getSession().catch(() => null)
    if (!session) return bad('未登入', 401)
    const { requireModule, ModuleDisabledError } = await import('@/lib/modules')
    try {
      await requireModule('finance')
      await requireModule('ai')
    } catch (e) {
      if (e instanceof ModuleDisabledError) return bad(e.message, 403)
      throw e
    }
    if (!canCreateLedger(session)) return bad('權限不足：未獲准輸入帳目', 403)
    if (!aiEnabled()) {
      return bad('未設定 OPENAI_API_KEY，無法辨識收據', 503)
    }

    const body = (await request.json()) as {
      dataBase64?: string
      mimeType?: string
      hintType?: string
    }
    const b64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '')
    if (!b64) return bad('缺少圖像資料')

    let buffer: Buffer
    try {
      buffer = Buffer.from(b64, 'base64')
    } catch {
      return bad('base64 解碼失敗')
    }
    if (!buffer.length || buffer.length > 12 * 1024 * 1024) {
      return bad('圖像過大或空白')
    }

    const hintRaw = String(body.hintType || '').toUpperCase()
    const hintType =
      hintRaw === 'INCOME' || hintRaw === 'EXPENSE' ? (hintRaw as 'INCOME' | 'EXPENSE') : undefined

    const result = await extractLedgerFieldsFromImage({ buffer, hintType })
    if (!result) {
      recordOpsInteraction({
        channel: 'WEB',
        kind: 'WEB_LEDGER_OCR',
        outcome: 'FAILED',
        actorUserId: session.userId,
        path: '/api/finance/ledger-ocr',
        narrative: `${session.name} 收支 OCR 無模型回應`,
      })
      return bad('辨識失敗或模型無回應，請人手填寫', 502)
    }

    recordOpsInteraction({
      channel: 'WEB',
      kind: 'WEB_LEDGER_OCR',
      outcome: 'OK',
      actorUserId: session.userId,
      path: '/api/finance/ledger-ocr',
      narrative: `${session.name} 收支 OCR 成功（金額${result.amount != null ? '有' : '無'}／日期${result.date ? '有' : '無'}）`,
      metrics: {
        hasAmount: result.amount != null,
        hasDate: Boolean(result.date),
        hasNote: Boolean(result.note),
      },
    })

    return NextResponse.json({
      ok: true,
      amount: result.amount,
      date: result.date,
      note: result.note,
      merchant: result.merchant,
      currency: result.currency,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[finance/ledger-ocr]', msg)
    return bad(`辨識失敗：${msg}`, 500)
  }
}
