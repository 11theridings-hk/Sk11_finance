import { NextResponse } from 'next/server'
import { isModuleActive } from '@/lib/modules'
import { runFinanceArApDigestPass } from '@/lib/reminders/finance-ar-ap-digest'
import { runFinanceChangesDigestPass } from '@/lib/reminders/finance-changes-digest'
import { runScheduleDigestPass } from '@/lib/reminders/schedule-digest'
import { runOpenItemsDigestPass } from '@/lib/reminders/open-items-digest'

/**
 * Cron: AR/AP daily DM + finance-changes DM + schedule D-7 group digests + open-items DMs.
 * Protect with CRON_SECRET header: Authorization: Bearer <CRON_SECRET>
 * Skips WhatsApp-delivered digests when whatsapp module is off; skips finance/schedule
 * segments when their modules are off. Does not delete logs.
 */
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization') || ''
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const [whatsappOn, financeOn, quotesOn] = await Promise.all([
    isModuleActive('whatsapp'),
    isModuleActive('finance'),
    isModuleActive('quotes-ops'),
  ])

  if (!whatsappOn) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: 'whatsapp_module_disabled',
    })
  }

  const arAp = financeOn ? await runFinanceArApDigestPass() : null
  const financeChanges = financeOn ? await runFinanceChangesDigestPass() : null
  const schedule = quotesOn ? await runScheduleDigestPass() : null
  const openItems = quotesOn || financeOn ? await runOpenItemsDigestPass() : null

  return NextResponse.json({
    ok: true,
    modules: { whatsapp: whatsappOn, finance: financeOn, 'quotes-ops': quotesOn },
    financeArAp: arAp
      ? {
          dayKey: arAp.dayKey,
          empty: arAp.empty,
          counts: arAp.counts,
          totals: arAp.totals,
          targetCount: arAp.targetCount,
          count: arAp.results.length,
          results: arAp.results,
        }
      : { skipped: true, reason: 'finance_module_disabled' },
    financeChanges: financeChanges
      ? {
          dayKey: financeChanges.dayKey,
          empty: financeChanges.empty,
          counts: financeChanges.counts,
          totals: financeChanges.totals,
          targetCount: financeChanges.targetCount,
          count: financeChanges.results.length,
          results: financeChanges.results,
        }
      : { skipped: true, reason: 'finance_module_disabled' },
    schedule: schedule
      ? {
          previewDays: schedule.previewDays,
          itemCount: schedule.itemCount,
          projectCount: schedule.projectCount,
          routedProjectCount: schedule.routedProjectCount,
          skippedNoGroup: schedule.skippedNoGroup,
          count: schedule.results.length,
          results: schedule.results,
        }
      : { skipped: true, reason: 'quotes_ops_module_disabled' },
    openItems: openItems
      ? {
          counts: openItems.counts,
          targetCount: openItems.targetCount,
          sentTargets: openItems.sentTargets,
          skippedEmpty: openItems.skippedEmpty,
          count: openItems.results.length,
          results: openItems.results,
        }
      : { skipped: true, reason: 'modules_disabled' },
  })
}
