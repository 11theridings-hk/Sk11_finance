import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { getActiveModuleIds } from '@/lib/modules'
import { canAccessSettings } from '@/lib/roles'
import { settingsTabsFor } from '@/lib/settings-tabs'
import SettingsTabNav from '@/components/SettingsTabNav'

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!canAccessSettings(session)) redirect('/')

  const activeModules = Array.from(await getActiveModuleIds())
  const tabs = settingsTabsFor(session)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">設定</h1>
        <p className="mt-1 text-sm text-zinc-500">公司資料、用戶權限與 WhatsApp 接駁。</p>
      </div>
      <SettingsTabNav tabs={tabs} activeModules={activeModules} />
      {children}
    </div>
  )
}
