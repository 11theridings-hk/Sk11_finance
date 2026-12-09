import { bufferToWebp, imageDataUrl } from '@/lib/media/server-webp'
import { aiApiKey, aiBaseUrl, aiRequestHeaders, resolveAiVisionModel } from '@/lib/ai/config'
import { isProviderPolicyError, visionModelFallbackChain } from '@/lib/ai/models'

export type LedgerOcrResult = {
  amount: number | null
  date: string | null
  note: string
  merchant: string | null
  currency: string | null
}

function todayHk(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' })
}

function normalizeDate(raw: unknown): string | null {
  const s = String(raw || '').trim()
  if (!s) return null
  const iso = s.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}-${String(Number(iso[3])).padStart(2, '0')}`
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  return null
}

function normalizeAmount(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 100) / 100
  }
  const s = String(raw || '')
    .replace(/,/g, '')
    .replace(/[^\d.]/g, '')
  const n = Number(s)
  if (!Number.isFinite(n) || !(n > 0)) return null
  return Math.round(n * 100) / 100
}

function buildNote(parsed: {
  merchant?: string
  summary?: string
  other?: string
  items?: string
}): string {
  const parts = [
    parsed.merchant ? `商戶：${String(parsed.merchant).trim()}` : '',
    parsed.summary ? String(parsed.summary).trim() : '',
    parsed.items ? String(parsed.items).trim() : '',
    parsed.other ? String(parsed.other).trim() : '',
  ].filter(Boolean)
  return parts.join('；').slice(0, 280)
}

/**
 * Vision OCR for a ledger receipt/invoice image (or rasterised PDF page).
 * Returns null fields when the model is unsure — caller keeps manual entry.
 */
export async function extractLedgerFieldsFromImage(input: {
  buffer: Buffer
  hintType?: 'INCOME' | 'EXPENSE'
}): Promise<LedgerOcrResult | null> {
  const apiKey = aiApiKey()
  if (!apiKey) return null
  const visionModel = await resolveAiVisionModel()

  const converted = await bufferToWebp(input.buffer)
  const dataUrl = imageDataUrl(converted.buffer, converted.mimeType)
  const hint =
    input.hintType === 'INCOME'
      ? '此單據較可能是收入／收款憑證。'
      : input.hintType === 'EXPENSE'
        ? '此單據較可能是支出／採購收據。'
        : '類型未知。'

  const system = `你是香港工程公司的收據／發票欄位抽取器。只輸出 JSON，不要 markdown。
欄位：
- amount: number（總金額，港幣為主；不確定則 null）
- date: string YYYY-MM-DD（單據日期；不確定則 null；今日參考 ${todayHk()} Asia/Hong_Kong）
- currency: string（如 HKD）或 null
- merchant: string 商戶／店名或 null
- summary: string 一句繁中摘要（品項／用途）
- items: string 可選，重點品項逗號分隔
- other: string 可選，其他有用字（發票號、付款方式等）
不要虛構金額或日期。${hint}`

  const models = visionModelFallbackChain(visionModel, aiBaseUrl())
  for (const model of models) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25000)
    try {
      const res = await fetch(`${aiBaseUrl()}/chat/completions`, {
        method: 'POST',
        headers: aiRequestHeaders(),
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: '這是商業收據／發票圖像。請抽取金額、日期，其餘重點寫入摘要欄。',
                },
                { type: 'image_url', image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
        signal: controller.signal,
      })
      const rawBody = await res.text()
      if (!res.ok) {
        let detail = rawBody.slice(0, 200)
        try {
          const j = JSON.parse(rawBody) as { error?: { message?: string } }
          detail = j.error?.message || detail
        } catch {
          /* keep */
        }
        if (isProviderPolicyError(res.status, detail)) continue
        return null
      }
      const json = JSON.parse(rawBody) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const content = json.choices?.[0]?.message?.content
      if (!content) continue
      const parsed = JSON.parse(content) as Record<string, unknown>
      return {
        amount: normalizeAmount(parsed.amount),
        date: normalizeDate(parsed.date),
        currency: parsed.currency ? String(parsed.currency).trim() || null : null,
        merchant: parsed.merchant ? String(parsed.merchant).trim() || null : null,
        note: buildNote({
          merchant: parsed.merchant ? String(parsed.merchant) : undefined,
          summary: parsed.summary ? String(parsed.summary) : undefined,
          items: parsed.items ? String(parsed.items) : undefined,
          other: parsed.other ? String(parsed.other) : undefined,
        }),
      }
    } catch {
      continue
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}
