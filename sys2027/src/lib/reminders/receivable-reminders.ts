/**
 * Backward-compatible entry points for WhatsApp「催收提醒」skill.
 * Daily cron now uses finance-ar-ap-digest (AR + AP combined).
 */
import {
  previewFinanceArApDigestPass,
  runFinanceArApDigestPass,
} from './finance-ar-ap-digest'

export type ReminderDispatchResult = {
  key: string
  status: 'already' | 'sent' | 'failed' | 'skipped'
  error?: string
}

/** @deprecated Prefer runFinanceArApDigestPass — kept for skill import path. */
export async function runReceivableReminderPass(opts?: { forceDigestKey?: string }) {
  const result = await runFinanceArApDigestPass(opts)
  return {
    ok: true as const,
    dueSoonCount: result.counts.arDueSoon,
    overdueCount: result.counts.arOverdue,
    apDueSoonCount: result.counts.apDueSoon,
    apOverdueCount: result.counts.apOverdue,
    apOpenCount: result.counts.apOpen,
    targetCount: result.targetCount,
    results: result.results,
    runId: result.runId,
    empty: result.empty,
    totals: result.totals,
  }
}

export async function previewReceivableReminderPass() {
  const preview = await previewFinanceArApDigestPass()
  return {
    dueSoonCount: preview.arDueSoonCount,
    overdueCount: preview.arOverdueCount,
    overdueTotal: preview.arOverdueTotal,
    apDueSoonCount: preview.apDueSoonCount,
    apOverdueCount: preview.apOverdueCount,
    apOpenCount: preview.apOpenCount,
    apOverdueTotal: preview.apOverdueTotal,
    targetCount: preview.targetCount,
    empty: preview.empty,
  }
}
