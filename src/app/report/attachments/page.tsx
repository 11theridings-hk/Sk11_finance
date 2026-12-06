import { getSession } from '../../actions/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getCurrentLocale } from '@/lib/locale'
import { createTranslator } from '@/lib/i18n'
import { getDefaultHomePath } from '@/lib/access'
import { getIncompleteLedgerAttachmentRecords } from '../../actions/ledgerAttachments'
import AttachmentsFollowupClient from './AttachmentsFollowupClient'

export const metadata = {
  title: '附件補齊',
}

export default async function LedgerAttachmentsFollowupPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (!session.isAdmin) redirect(getDefaultHomePath(session))

  const locale = await getCurrentLocale()
  const t = createTranslator(locale)
  const { items, totalIncomplete } = await getIncompleteLedgerAttachmentRecords()

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#E8F1FF_0%,_#F2F2F7_42%,_#F7F8FA_100%)]">
      <header className="sticky top-0 z-10 border-b border-gray-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/report"
            className="flex items-center text-sm font-semibold text-[#007AFF] hover:opacity-80"
          >
            <span className="mr-1 text-xl leading-none">‹</span> {t('report')}
          </Link>
          <h1 className="ml-4 text-lg font-bold text-gray-900">{t('ledgerAttachFollowupTitle')}</h1>
        </div>
      </header>

      <main className="mx-auto mt-4 max-w-7xl p-4 pb-10 sm:px-6 lg:px-8">
        <AttachmentsFollowupClient
          locale={locale}
          items={items}
          totalIncomplete={totalIncomplete}
        />
      </main>
    </div>
  )
}
