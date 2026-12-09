import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { aiApiKey, aiBaseUrl, resolveAiTextModel } from '@/lib/ai/config'
import { aggregateOpsPeriod, type OpsPeriodStats } from '@/lib/ops-log/aggregate'

const PROMPT_VERSION = 'ops-review-v1'

function hkYmd(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Previous complete HK calendar week Mon 00:00 → next Mon 00:00. */
export function previousHkWeekRange(now = new Date()) {
  const wd = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Hong_Kong',
    weekday: 'short',
  }).format(now)
  const map: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 0,
  }
  const day = map[wd] ?? 1
  const sinceMon = day === 0 ? 6 : day - 1
  const thisMonKey = shiftHkDateKey(hkYmd(now), -sinceMon)
  const prevMonKey = shiftHkDateKey(thisMonKey, -7)
  const periodStart = hkDateKeyToUtcInstant(prevMonKey)
  const periodEnd = hkDateKeyToUtcInstant(thisMonKey)
  return { periodStart, periodEnd, periodKey: prevMonKey }
}

function shiftHkDateKey(ymd: string, deltaDays: number) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

/** Treat YYYY-MM-DD as HK calendar day start ≈ UTC+8 midnight stored as Date. */
function hkDateKeyToUtcInstant(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  // Asia/Hong_Kong is UTC+8 without DST
  return new Date(Date.UTC(y, m - 1, d, -8, 0, 0))
}

function statsToMarkdown(stats: OpsPeriodStats) {
  const lines = [
    `# 營運接觸統計（${stats.periodStart.slice(0, 10)} → ${stats.periodEnd.slice(0, 10)}）`,
    '',
    `- 總接觸：${stats.total}`,
    `- WhatsApp 佔比：${stats.waShare}%`,
    `- unknown 率：${stats.unknownRate}%`,
    `- 缺資料(NEED_INFO)率：${stats.needInfoRate}%`,
    `- 取消率：${stats.cancelRate}%`,
    '',
    '## 渠道',
    ...Object.entries(stats.byChannel).map(([k, v]) => `- ${k}：${v}`),
    '',
    '## 結果',
    ...Object.entries(stats.byOutcome).map(([k, v]) => `- ${k}：${v}`),
    '',
    '## 熱門 kind',
    ...stats.byKind.slice(0, 10).map((r) => `- ${r.kind}：${r.count}`),
    '',
    '## 熱門 intent',
    ...stats.byIntent.slice(0, 10).map((r) => `- ${r.intent}：${r.count}`),
  ]
  return lines.join('\n')
}

async function aiReview(stats: OpsPeriodStats): Promise<{
  reportMd: string
  recommendations: unknown
  model: string
} | null> {
  const apiKey = aiApiKey()
  if (!apiKey || stats.total === 0) return null
  const textModel = await resolveAiTextModel()

  const system = `你是工程作業系統的營運 UX 檢討顧問。只輸出 JSON：
{
  "reportMd": "繁中 Markdown 檢討（使用畫像、三大摩擦、可驗證下期指標）",
  "recommendations": [ { "title": "", "why": "", "action": "", "metric": "" } ]
}
規則：只根據提供的統計與抽樣敘述；不要建議閒聊／私人助理／私人記帳；不要虛構數字。`

  const user = JSON.stringify(
    {
      stats: {
        ...stats,
        sampleNarratives: stats.sampleNarratives.slice(0, 25),
      },
    },
    null,
    0
  )

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)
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
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content
    if (!content) return null
    const parsed = JSON.parse(content) as {
      reportMd?: string
      recommendations?: unknown
    }
    const reportMd = String(parsed.reportMd || '').trim()
    if (!reportMd) return null
    return {
      reportMd: reportMd.slice(0, 12000),
      recommendations: parsed.recommendations ?? [],
      model: textModel,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Build weekly ops review: always stats; AI narrative when key present.
 * Idempotent per periodStart (reuse existing row).
 */
export async function runOpsWeeklyReviewPass(opts?: { force?: boolean }) {
  const { periodStart, periodEnd, periodKey } = previousHkWeekRange()

  const existing = await prisma.opsReviewReport.findFirst({
    where: { periodStart, periodEnd },
    orderBy: { generatedAt: 'desc' },
  })
  if (existing && !opts?.force) {
    return {
      skipped: true as const,
      periodKey,
      reportId: existing.id,
      reason: 'already_exists',
    }
  }

  const stats = await aggregateOpsPeriod({ periodStart, periodEnd })
  const ai = await aiReview(stats)
  const reportMd = ai
    ? `${ai.reportMd}\n\n---\n\n${statsToMarkdown(stats)}`
    : `${statsToMarkdown(stats)}\n\n_（未設定 OPENAI_API_KEY 或樣本為 0：僅統計報告）_`

  const row = existing
    ? await prisma.opsReviewReport.update({
        where: { id: existing.id },
        data: {
          statsJson: stats as unknown as Prisma.InputJsonValue,
          reportMd,
          recommendationsJson: (ai?.recommendations ?? []) as Prisma.InputJsonValue,
          model: ai?.model ?? null,
          promptVersion: PROMPT_VERSION,
          status: 'PUBLISHED',
          generatedAt: new Date(),
        },
      })
    : await prisma.opsReviewReport.create({
        data: {
          periodStart,
          periodEnd,
          statsJson: stats as unknown as Prisma.InputJsonValue,
          reportMd,
          recommendationsJson: (ai?.recommendations ?? []) as Prisma.InputJsonValue,
          model: ai?.model ?? null,
          promptVersion: PROMPT_VERSION,
          status: 'PUBLISHED',
        },
      })

  return {
    skipped: false as const,
    periodKey,
    reportId: row.id,
    totalEvents: stats.total,
    usedAi: Boolean(ai),
  }
}
