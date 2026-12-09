import { NextResponse } from 'next/server'
import { runOpsWeeklyReviewPass } from '@/lib/ops-log/review'
import { recordOpsInteraction } from '@/lib/ops-log/write'

/**
 * Weekly ops UX review: aggregate OpsInteractionLog → OpsReviewReport.
 * Protect with CRON_SECRET: Authorization: Bearer <CRON_SECRET>
 * Query ?force=1 to regenerate the same period.
 */
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization') || ''
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const url = new URL(request.url)
  const force = url.searchParams.get('force') === '1'

  const result = await runOpsWeeklyReviewPass({ force })

  recordOpsInteraction({
    channel: 'CRON',
    kind: 'CRON_OPS_REVIEW',
    outcome: 'OK',
    narrative: result.skipped
      ? `週檢討已存在，略過（${result.periodKey}）`
      : `產出週檢討 ${result.periodKey}（事件 ${result.totalEvents}／AI ${result.usedAi ? '有' : '無'}）`,
    refType: 'OpsReviewReport',
    refId: result.reportId,
    metrics: result as unknown as Record<string, unknown>,
  })

  return NextResponse.json({ ok: true, ...result })
}
