'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { createTranslator, formatCurrency, type Locale } from '@/lib/i18n'
import {
  REQUIRED_LEDGER_ATTACHMENT_KINDS,
  type LedgerAttachmentKindValue,
  type RequiredLedgerAttachmentKind,
} from '@/lib/ledgerAttachment'
import { ledgerAttachmentKindLabel } from '@/components/LedgerAttachmentKindSelect'
import {
  getLedgerRecordDetail,
  type IncompleteLedgerRecord,
} from '../../actions/ledgerAttachments'
import RecordDetailModal from '../../RecordDetailModal'

function kindChip(
  t: ReturnType<typeof createTranslator>,
  kind: LedgerAttachmentKindValue,
  tone: 'missing' | 'present'
) {
  const base =
    tone === 'missing'
      ? 'bg-[#FF9500]/10 text-[#FF9500]'
      : 'bg-[#34C759]/10 text-[#34C759]'
  return (
    <span key={`${tone}-${kind}`} className={`rounded px-2 py-0.5 text-[10px] font-bold ${base}`}>
      {ledgerAttachmentKindLabel(t, kind)}
    </span>
  )
}

export default function AttachmentsFollowupClient({
  locale,
  items,
  totalIncomplete,
}: {
  locale: Locale
  items: IncompleteLedgerRecord[]
  totalIncomplete: number
}) {
  const t = createTranslator(locale)
  const [onlyWithFiles, setOnlyWithFiles] = useState(false)
  const [detailRecord, setDetailRecord] = useState<any | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const visible = useMemo(() => {
    if (!onlyWithFiles) return items
    return items.filter((row) => row.attachmentCount > 0)
  }, [items, onlyWithFiles])

  const openDetail = async (id: string) => {
    setLoadingId(id)
    try {
      const match = await getLedgerRecordDetail(id)
      if (match) setDetailRecord(match)
    } finally {
      setLoadingId(null)
    }
  }

  const missingLabel = (kinds: RequiredLedgerAttachmentKind[]) =>
    kinds.map((k) => ledgerAttachmentKindLabel(t, k)).join('、')

  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900">{t('ledgerAttachFollowupTitle')}</h2>
        <p className="mt-2 text-sm text-gray-600">{t('ledgerAttachFollowupHint')}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="rounded-full bg-[#F2F2F7] px-3 py-1.5 font-semibold text-gray-700">
            {t('ledgerAttachIncompleteCount').replace('{count}', String(totalIncomplete))}
          </span>
          <label className="flex items-center gap-2 text-gray-600">
            <input
              type="checkbox"
              checked={onlyWithFiles}
              onChange={(e) => setOnlyWithFiles(e.target.checked)}
              className="rounded text-[#007AFF] focus:ring-[#007AFF]"
            />
            {t('ledgerAttachOnlyWithFiles')}
          </label>
          <Link href="/report" className="font-semibold text-[#007AFF] hover:underline">
            {t('financeReportExport')}
          </Link>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-500">
          <span>{t('ledgerAttachRequiredLabel')}:</span>
          {REQUIRED_LEDGER_ATTACHMENT_KINDS.map((kind) => (
            <span key={kind} className="rounded bg-[#007AFF]/10 px-2 py-0.5 font-semibold text-[#007AFF]">
              {ledgerAttachmentKindLabel(t, kind)}
            </span>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        {visible.length === 0 ? (
          <div className="rounded-3xl border border-gray-100 bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
            {t('ledgerAttachFollowupEmpty')}
          </div>
        ) : (
          visible.map((row) => (
            <article
              key={row.id}
              className="rounded-3xl border border-gray-100 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900">
                      {new Date(row.date).toLocaleDateString(locale === 'en' ? 'en-HK' : 'zh-HK')}
                    </span>
                    <span
                      className={`text-sm font-bold ${row.amount >= 0 ? 'text-[#007AFF]' : 'text-[#FF3B30]'}`}
                    >
                      {formatCurrency(locale, row.amount)}
                    </span>
                    <span className="text-xs text-gray-400">
                      {row.type === 'INCOME' ? t('income') : t('expense')}
                    </span>
                  </div>
                  <div className="truncate text-sm text-gray-700">{row.categoryPath}</div>
                  <div className="truncate text-xs text-gray-500">
                    {[row.poolName, row.userName, row.content || row.note].filter(Boolean).join(' · ') ||
                      '—'}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {row.presentKinds.map((k) =>
                      kindChip(t, k as LedgerAttachmentKindValue, 'present')
                    )}
                    {row.missingKinds.map((k) => kindChip(t, k, 'missing'))}
                  </div>
                  <div className="text-xs text-gray-500">
                    {t('attachmentCount')}: {row.attachmentCount} · {t('ledgerAttachMissing')}:{' '}
                    {missingLabel(row.missingKinds)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loadingId === row.id}
                  onClick={() => void openDetail(row.id)}
                  className="shrink-0 rounded-xl bg-[#007AFF] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {loadingId === row.id ? t('queryLoading') : t('ledgerAttachBackfill')}
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {detailRecord ? (
        <RecordDetailModal
          record={detailRecord}
          locale={locale}
          onClose={() => setDetailRecord(null)}
        />
      ) : null}
    </div>
  )
}
