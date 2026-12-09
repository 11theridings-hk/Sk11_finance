import { aiApiKey, aiBaseUrl, resolveAiTextModel } from '@/lib/ai/config'

const LOCK_RE =
  /(\bhttps?:\/\/[^\s]+|\bwww\.[^\s]+|HK\$\s*[\d,]+(?:\.\d+)?|\$\s*[\d,]+(?:\.\d+)?|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?|\b\d+\.\d{2}\b|\b[PQ]-\d{4}-\d+\b|\bP-\d[\w\-]*\b|\bQ-\d[\w\-]*\b|\b(?:P|U)\d\b|\bPW\b|\bR1\b|\bH\b)/gi

/**
 * Soften WhatsApp system replies for readability while locking numbers,
 * money, URLs, and project/quote codes so AI cannot invent or alter them.
 * No API key / failure → return original text.
 */
export async function polishWhatsAppReply(text: string): Promise<string> {
  const original = String(text || '').trim()
  if (!original || original.length < 12) return original

  const { isModuleActive } = await import('@/lib/modules')
  if (!(await isModuleActive('ai'))) return original

  const apiKey = aiApiKey()
  if (!apiKey) return original
  const textModel = await resolveAiTextModel()

  const locks: string[] = []
  const locked = original.replace(LOCK_RE, (m) => {
    const i = locks.length
    locks.push(m)
    return `⟦L${i}⟧`
  })

  const system = `你是工程作業系統的 WhatsApp 回覆潤飾器。只輸出潤飾後的純文字，不要 markdown、不要前言。
規則：
1. 保留所有 ⟦Ln⟧ 佔位符一字不改、不增刪。
2. 可整理條列、標點、繁中語氣，令更易讀；不要加表情。
3. 不可新增系統沒有的金額、連結、單號、承諾或功能。
4. 不可把營運回覆改成閒聊或私人助手口吻。
5. 若原文已清晰，可幾乎原樣返回。`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(`${aiBaseUrl()}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: textModel,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: locked },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return original
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    let out = String(json.choices?.[0]?.message?.content || '').trim()
    if (!out) return original

    for (let i = 0; i < locks.length; i++) {
      const token = `⟦L${i}⟧`
      if (!out.includes(token)) return original
      out = out.split(token).join(locks[i])
    }
    if (/⟦L\d+⟧/.test(out)) return original
    return out.slice(0, 4000)
  } catch {
    return original
  } finally {
    clearTimeout(timer)
  }
}
